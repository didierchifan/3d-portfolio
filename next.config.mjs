/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["three"],
  reactStrictMode: true,
  swcMinify: true,
  // Eras live at their axis names (app/components/time-travel/stations.js); their old addresses lead
  // there. Temporary (307) while the names may still change. Exact paths only: /pingpong/ping-pong-6.glb
  // and /architecture/… stay the public assets they are.
  async redirects() {
    return [
      { source: "/architecture", destination: "/m-arch", permanent: false },
      { source: "/pingpong", destination: "/ping-pong-6", permanent: false },
      { source: "/dj", destination: "/dj-ing", permanent: false },
      { source: "/present", destination: "/building-websites", permanent: false },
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
