import { sanitizePhoneNumber } from "./whatsapp.js";

/**
 * Detect whether the current runtime supports the W3C Contact Picker API
 * (Android Chrome / Installed Android PWA on HTTPS) and/or mobile/PWA context.
 */
export function getPhoneContactCapabilities() {
  const hasWindow = typeof window !== "undefined";
  const hasNavigator = typeof navigator !== "undefined";

  const hasContactPicker =
    hasWindow &&
    hasNavigator &&
    "contacts" in navigator &&
    "ContactsManager" in window;

  const isSecureContext = hasWindow ? Boolean(window.isSecureContext) : false;

  const isStandalone =
    hasWindow &&
    (Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches) ||
      window.navigator?.standalone === true);

  const isMobile =
    hasWindow &&
    hasNavigator &&
    (Boolean(window.matchMedia?.("(pointer: coarse)")?.matches) ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ""));

  return {
    hasContactPicker,
    isSecureContext,
    isStandalone,
    isMobile,
    canPickNatively: hasContactPicker && isSecureContext
  };
}

/**
 * Normalize a raw phone string to a comparable digit key for deduplication.
 */
function normalizePhoneKey(phone) {
  const sanitized = sanitizePhoneNumber(phone);
  if (sanitized) return sanitized;
  return String(phone || "").replace(/[^0-9]/g, "");
}

/**
 * Open the native Android / PWA Contact Picker and return normalized entries.
 */
export async function pickPhoneContacts({ multiple = true } = {}) {
  const { hasContactPicker, isSecureContext } = getPhoneContactCapabilities();

  if (!hasContactPicker) {
    throw new Error("Phone Contact Picker is supported in Chrome on Android.");
  }

  if (!isSecureContext) {
    throw new Error("Phone Contact Picker requires HTTPS or an installed PWA.");
  }

  let requestedProps = ["name", "tel"];
  if (typeof navigator.contacts.getProperties === "function") {
    try {
      const supported = await navigator.contacts.getProperties();
      const desired = ["name", "tel"].filter((p) => supported.includes(p));
      if (desired.length > 0) {
        requestedProps = desired;
      }
    } catch {
      // Fallback to default ["name", "tel"] if getProperties throws
    }
  }

  const selected = await navigator.contacts.select(requestedProps, { multiple });
  if (!Array.isArray(selected) || selected.length === 0) {
    return [];
  }

  const parsed = [];
  for (const entry of selected) {
    const rawNames = Array.isArray(entry.name) ? entry.name : entry.name ? [entry.name] : [];
    const rawTels = Array.isArray(entry.tel) ? entry.tel : entry.tel ? [entry.tel] : [];

    const firstValidTel = rawTels
      .map((t) => String(t || "").trim())
      .find((t) => t.replace(/[^0-9]/g, "").length >= 5);

    if (!firstValidTel) continue;

    const cleanName =
      rawNames
        .map((n) => String(n || "").trim())
        .find(Boolean) || firstValidTel;

    parsed.push({
      name: cleanName,
      phone: firstValidTel
    });
  }

  return parsed;
}

/**
 * Parse contacts from a standard .vcf (vCard 2.1 / 3.0 / 4.0) file as a fallback
 * for iOS PWAs or browsers without the Contact Picker API.
 */
export function parseVCardContacts(vcfContent) {
  if (!vcfContent) return [];

  // Unfold RFC 6350/2426 continuation lines (CRLF/LF followed by single space or tab)
  const unfolded = String(vcfContent).replace(/\r?\n[ \t]/g, "");
  const blocks = unfolded.split(/END:VCARD/i);
  const results = [];

  for (const block of blocks) {
    if (!/BEGIN:VCARD/i.test(block)) continue;
    const lines = block.split(/\r?\n/);
    let fullName = "";
    let structuredName = "";
    let phone = "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) continue;

      const propPart = line.slice(0, colonIdx).toUpperCase();
      const valuePart = line.slice(colonIdx + 1).trim();
      const propName = propPart.split(";")[0];

      if (propName === "FN" && valuePart && !fullName) {
        fullName = valuePart;
      } else if (propName === "N" && valuePart && !structuredName) {
        const parts = valuePart
          .split(";")
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.length >= 2) {
          structuredName = `${parts[1]} ${parts[0]}`.trim();
        } else if (parts.length === 1) {
          structuredName = parts[0];
        }
      } else if (propName === "TEL" && valuePart && !phone) {
        const cleanedTel = valuePart.replace(/^tel:/i, "").trim();
        if (cleanedTel.replace(/[^0-9]/g, "").length >= 5) {
          phone = cleanedTel;
        }
      }
    }

    if (phone) {
      results.push({
        name: fullName || structuredName || phone,
        phone
      });
    }
  }

  return results;
}

/**
 * Merge newly picked/imported phone contacts into existing saved faculty contacts
 * without creating duplicate phone numbers.
 */
export function mergePhoneContacts(existingContacts = [], incomingContacts = []) {
  const existingKeys = new Set(
    existingContacts.map((c) => normalizePhoneKey(c.phone)).filter(Boolean)
  );

  const addedContacts = [];
  let skippedCount = 0;
  const baseTs = Date.now();

  incomingContacts.forEach((item, idx) => {
    const cleanPhone = String(item.phone || "").trim();
    const cleanName = String(item.name || "").trim() || cleanPhone;
    const key = normalizePhoneKey(cleanPhone);

    if (!key || existingKeys.has(key)) {
      skippedCount += 1;
      return;
    }

    existingKeys.add(key);
    addedContacts.push({
      id: `faculty_${baseTs}_${idx}`,
      name: cleanName,
      phone: cleanPhone
    });
  });

  return {
    updatedContacts: [...existingContacts, ...addedContacts],
    addedContacts,
    skippedCount
  };
}
