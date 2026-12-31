const SecureSnapCrypto = (() => {
  const te = new TextEncoder();
  const td = new TextDecoder();
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function sha256Hex(data) {
    const buf = typeof data === 'string' ? te.encode(data) : data;
    const h = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function generateIdentity() {
    const ed = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const x  = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveKey', 'deriveBits']);
    const pubEd = await crypto.subtle.exportKey('raw', ed.publicKey);
    const pubX  = await crypto.subtle.exportKey('raw', x.publicKey);
    return {
      edPriv: ed.privateKey, edPub: ed.publicKey,
      xPriv: x.privateKey, xPub: x.publicKey,
      pubEdB64: b64(pubEd), pubXB64: b64(pubX),
      userId: await sha256Hex(pubEd),
    };
  }

  async function encryptForRecipient(recipientPubXB64, plaintext) {
    const recipientPub = await crypto.subtle.importKey('raw', fromB64(recipientPubXB64), { name: 'X25519' }, false, []);
    const ephemeral = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveKey', 'deriveBits']);
    const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: recipientPub }, ephemeral.privateKey, 256);
    const aesKey = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, te.encode(plaintext));
    return {
      ciphertext: b64(ct),
      ephemeral_pub: b64(await crypto.subtle.exportKey('raw', ephemeral.publicKey)),
      iv: b64(iv),
      ciphertext_hash: await sha256Hex(ct),
    };
  }

  async function decryptFromSender(ephemeralPubB64, ciphertextB64, ivB64, myXPriv) {
    const ephPub = await crypto.subtle.importKey('raw', fromB64(ephemeralPubB64), { name: 'X25519' }, false, []);
    const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: ephPub }, myXPriv, 256);
    const aesKey = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, aesKey, fromB64(ciphertextB64));
    return td.decode(pt);
  }

  async function signRequest(edPriv, payloadObj) {
    const payload = JSON.stringify({
      recipientId: payloadObj.recipientId,
      ciphertextHash: payloadObj.ciphertextHash,
      requestId: payloadObj.requestId,
      expiresAt: payloadObj.expiresAt,
      nonce: payloadObj.nonce,
    });
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, edPriv, te.encode(payload));
    return b64(sig);
  }

  async function exportEncryptedBackup(identity, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const keyMat = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
    const aes = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMat, { name: 'AES-GCM', length: 256 }, false, ['encrypt']
    );
    const payload = JSON.stringify({
      edPriv: b64(await crypto.subtle.exportKey('pkcs8', identity.edPriv)),
      xPriv:  b64(await crypto.subtle.exportKey('pkcs8', identity.xPriv)),
      pubEdB64: identity.pubEdB64,
      pubXB64:  identity.pubXB64,
    });
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, te.encode(payload));
    return { salt: b64(salt), iv: b64(iv), data: b64(ct) };
  }

  return { generateIdentity, encryptForRecipient, decryptFromSender, signRequest, exportEncryptedBackup, sha256Hex, b64, fromB64 };
})();
