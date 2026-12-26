import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	/* config options here */
};

export default nextConfig;

// Enable calling `getCloudflareContext()` in `next dev`.
// See https://opennext.js.org/cloudflare/bindings#local-access-to-bindings.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
// Workers AI (« Tu pourrais aussi aimer » des comics) est une liaison distante : elle demande une session Cloudflare.
// En CI (GitHub Actions, CI=true), le build n'en a pas besoin et il n'y a pas de jeton : liaisons distantes coupées.
initOpenNextCloudflareForDev({ remoteBindings: !process.env.CI });
