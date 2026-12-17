/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["three"],
  reactStrictMode: true,
  swcMinify: true,
  // The Merry X-mas AR cards (github.com/didierchifan/merry-xmas-26) are their own Vercel project,
  // proxied here. Their QR codes encode didierchifan.com/merry-x-mas, so this path must stay.
  // The bare path has its own rule: `:path*` would forward it as /merry-x-mas/, which the app 404s.
  async rewrites() {
    return [
      {
        source: "/merry-x-mas",
        destination: "https://merry-xmas-26.vercel.app/merry-x-mas",
      },
      {
        source: "/merry-x-mas/:path+",
        destination: "https://merry-xmas-26.vercel.app/merry-x-mas/:path+",
      },
    ];
  },
  webpack: (config) => {
    //webpack rule for handling GLSL files
    config.module.rules.push({
      test: /\.(glsl|frag|vert)$/,
      exclude: /node_modules/,
      use: [
        "raw-loader",
        {
          loader: "glslify-loader",
          options: {
            transform: [["glslify-hex", { "option-1": true, "option-2": 42 }]],
          },
        },
      ],
    });

    // Add webpack rule for handling SVG files
    config.module.rules.push({
      test: /\.svg$/,
      use: ["@svgr/webpack"],
    });
    return config;
  },
};

export default nextConfig;
