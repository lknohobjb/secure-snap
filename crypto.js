const SecureSnapCrypto = (() => {
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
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

  async function encryptIdentityForStorage(identity, password) {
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
      pubEdB64: identity.pubEdB64, pubXB64: identity.pubXB64,
    });
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, te.encode(payload));
    return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(ct) };
  }

  async function decryptIdentityFromStorage(jsonStr, password) {
    const obj = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
    const salt = fromB64(obj.salt), iv = fromB64(obj.iv);
    const keyMat = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
    const aes = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMat, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
    );
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, fromB64(obj.data));
    const payload = JSON.parse(td.decode(pt));
    const edPriv = await crypto.subtle.importKey('pkcs8', fromB64(payload.edPriv), { name: 'Ed25519' }, false, ['sign']);
    const xPriv  = await crypto.subtle.importKey('pkcs8', fromB64(payload.xPriv),  { name: 'X25519' },  false, ['deriveKey', 'deriveBits']);
    const pubEd = await crypto.subtle.importKey('raw', fromB64(payload.pubEdB64), { name: 'Ed25519' }, false, ['verify']);
    const pubX  = await crypto.subtle.importKey('raw', fromB64(payload.pubXB64),  { name: 'X25519' },  false, []);
    return {
      edPriv, edPub: pubEd, xPriv, xPub: pubX,
      pubEdB64: payload.pubEdB64, pubXB64: payload.pubXB64,
      userId: await sha256Hex(fromB64(payload.pubEdB64)),
    };
  }

  async function encryptForRecipient(recipientPubXB64, plaintext) {
    const recipientPub = await crypto.subtle.importKey('raw', fromB64(recipientPubXB64), { name: 'X25519' }, false, []);
    const ephemeral = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveKey', 'deriveBits']);
    const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: recipientPub }, ephemeral.privateKey, 256);
    const aesKey = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, te.encode(plaintext));
    const ctB64 = b64(ct);
    return {
      ciphertext: ctB64,
      ephemeral_pub: b64(await crypto.subtle.exportKey('raw', ephemeral.publicKey)),
      iv: b64(iv),
      ciphertext_hash: await sha256Hex(fromB64(ctB64)),
    };
  }

  async function decryptFromSender(ephemeralPubB64, ciphertextB64, ivB64, myXPriv) {
    const ephPub = await crypto.subtle.importKey('raw', fromB64(ephemeralPubB64), { name: 'X25519' }, false, []);
    const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: ephPub }, myXPriv, 256);
    const aesKey = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, aesKey, fromB64(ciphertextB64));
    return td.decode(pt);
  }

  async function signNonce(edPriv, nonceB64) {
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, edPriv, fromB64(nonceB64));
    return b64(sig);
  }

  async function signCuratorOp(edPriv, op) {
    const payload = [
      op.recipient_id, op.recipient_pub_x, op.ephemeral_pub,
      op.request_id, op.expires_at, op.nonce, op.iv, op.server_hash,
    ].join('|');
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, edPriv, te.encode(payload));
    return b64(sig);
  }

  async function signRecipientFetch(edPriv, code, recipientPubEdB64) {
    const ts = Math.floor(Date.now() / 1000);
    const msg = `${code}|${recipientPubEdB64}|${ts}`;
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, edPriv, te.encode(msg));
    return b64(sig) + '|' + ts;
  }

  async function signRecipientAck(edPriv, code, ciphertextHash) {
    const msg = `ack|${code}|${ciphertextHash}`;
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, edPriv, te.encode(msg));
    return b64(sig);
  }

  return {
    generateIdentity, encryptIdentityForStorage, decryptIdentityFromStorage,
    encryptForRecipient, decryptFromSender,
    signNonce, signCuratorOp, signRecipientFetch, signRecipientAck,
    sha256Hex, b64, fromB64,
  };
})();
