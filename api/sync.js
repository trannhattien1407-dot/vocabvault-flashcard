const { put, list } = require('@vercel/blob');

function sanitizeVaultId(raw) {
  const clean = String(raw || 'VOCAB-MAIN')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  return clean.length >= 2 ? clean : 'VOCAB-MAIN';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(500).json({ error: 'BLOB_READ_WRITE_TOKEN is not configured' });
  }

  const vaultId = sanitizeVaultId(req.query.vault);
  const blobPath = `vaults/${vaultId}.json`;

  try {
    if (req.method === 'GET') {
      const { blobs } = await list({ prefix: blobPath, limit: 5 });
      const exact = blobs.find((b) => b.pathname === blobPath) || blobs[0];
      if (!exact) {
        return res.status(200).json({ exists: false, vault: vaultId, data: null });
      }
      const response = await fetch(`${exact.url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) {
        return res.status(200).json({ exists: false, vault: vaultId, data: null });
      }
      const data = await response.json();
      return res.status(200).json({ exists: true, vault: vaultId, data });
    }

    if (req.method === 'POST') {
      let payload = req.body;
      if (typeof payload === 'string') {
        payload = JSON.parse(payload);
      }
      if (!payload || typeof payload !== 'object') {
        return res.status(400).json({ error: 'Invalid payload' });
      }

      const toSave = {
        ...payload,
        vault: vaultId,
        serverUpdatedAt: Date.now(),
      };

      const blob = await put(blobPath, JSON.stringify(toSave), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 0,
      });

      return res.status(200).json({
        ok: true,
        vault: vaultId,
        updatedAt: toSave.updatedAt || toSave.serverUpdatedAt,
        url: blob.url,
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Sync API error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
};
