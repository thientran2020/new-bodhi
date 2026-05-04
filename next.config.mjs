/** @type {import('next').NextConfig} */
const nextConfig = {
  // Produces a self-contained build under .next/standalone — required for the
  // multi-stage Docker image so the runner stage needs no node_modules copy.
  output: "standalone",
  experimental: {
    // CJS adapter + webpack: avoid undefined.call on /api/auth/[...nextauth]
    serverComponentsExternalPackages: ["mongodb", "@next-auth/mongodb-adapter"],
  },
};

export default nextConfig;
