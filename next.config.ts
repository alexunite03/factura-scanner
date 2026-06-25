import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Paquetes server-only que NO deben empaquetarse en el bundle (libSQL trae un
  // binario nativo para el modo file:; Netlify Blobs es solo de servidor). Se
  // dejan como require en runtime, que es lo que esperan estas librerías.
  serverExternalPackages: ["@libsql/client", "libsql", "@netlify/blobs"],
};

export default nextConfig;
