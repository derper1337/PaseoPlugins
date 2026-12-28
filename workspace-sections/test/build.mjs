import esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["test/harness.tsx"],
  bundle: true,
  outfile: "test/dist/bundle.js",
  format: "iife",
  logLevel: "info",
  alias: {
    "@getpaseo/plugin/client/ui": "./test/mock-ui.tsx",
    "@getpaseo/plugin/client": "./test/mock-client.tsx",
    "@getpaseo/plugin": "./test/mock-core.ts",
    "react-native": "react-native-web",
  },
});
