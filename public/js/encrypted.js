const encoder = new TextEncoder();
const to64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const from64 = (s) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
async function derive(secret, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(data, secret) {
  if (secret.length < 12) throw Error("Use at least 12 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = encoder.encode(JSON.stringify(data));
  if (bytes.length > 1490000)
    throw Error("This backup exceeds the restore limit.");
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await derive(secret, salt),
    bytes,
  );
  return {
    format: "Sprint Katha encrypted v1",
    salt: to64(salt),
    iv: to64(iv),
    ciphertext: to64(new Uint8Array(encrypted)),
  };
}
export async function openBackup(file, secret) {
  try {
    if (
      file.format !== "Sprint Katha encrypted v1" ||
      file.ciphertext.length > 2000000
    )
      throw Error();
    const iv = from64(file.iv),
      salt = from64(file.salt);
    if (iv.length !== 12 || salt.length !== 16) throw Error();
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      await derive(secret, salt),
      from64(file.ciphertext),
    );
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw Error("Incorrect passphrase or damaged backup.");
  }
}
