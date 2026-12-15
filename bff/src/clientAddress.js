const PRIVATE_ADDRESS =
  /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;

function bareAddress(address) {
  return String(address || "")
    .trim()
    .replace(/^::ffff:/i, "");
}

/**
 * The visitor's address. The BFF sits behind nginx (and the edge proxy), so
 * the socket is a proxy: walking `X-Forwarded-For` from the right, the first
 * public address is the one the edge saw. Entries further left come from the
 * browser and are never trusted over it. Used for budgets and the API's
 * limits per IP only, never logged.
 */
function clientAddress(req) {
  const hops = [
    bareAddress(req.socket.remoteAddress),
    ...String(req.get("x-forwarded-for") || "")
      .split(",")
      .map(bareAddress)
      .filter(Boolean)
      .reverse(),
  ];
  return hops.find((hop) => !PRIVATE_ADDRESS.test(hop)) || hops[0];
}

module.exports = { clientAddress };
