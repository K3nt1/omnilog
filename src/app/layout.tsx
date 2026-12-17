import type { Metadata, Viewport } from "next";
import {
	Bangers,
	Bungee,
	Bebas_Neue,
	Caveat,
	Dela_Gothic_One,
	DM_Serif_Display,
	Fira_Sans_Condensed,
	Fraunces,
	Geist_Mono,
	Inter,
	Limelight,
	Literata,
	M_PLUS_Rounded_1c,
	Manrope,
	Noto_Serif,
	Noto_Serif_Display,
	Nunito,
	Playfair_Display,
	Press_Start_2P,
	Roboto_Condensed,
	Shippori_Mincho_B1,
	Space_Grotesk,
	VT323,
} from "next/font/google";
import Link from "next/link";
import { AppSetup } from "@/components/AppSetup";
import { Nav } from "@/components/Nav";
import { getCurrentUser } from "@/lib/auth";
import { DEFAULT_APPEARANCE, themeBootScript } from "@/lib/theme";
import { APP_VERSION } from "@/lib/version";
import { RELEASE_NOTES, unseenNotes } from "@/lib/nouveautes";
import { WhatsNew } from "@/components/WhatsNew";
import type { CurrentUser } from "@/lib/user";
import "./globals.css";

// Texte courant (toutes les pages) et titres du style « réseau » (v0.16).
const inter = Inter({
	variable: "--font-inter",
	subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
	variable: "--font-space-grotesk",
	subsets: ["latin"],
	weight: ["500", "700"],
});

// Titres de l'ambiance « papier » (Aujourd'hui, Calendrier).
const fraunces = Fraunces({
	variable: "--font-fraunces",
	subsets: ["latin"],
	weight: ["400", "600", "700"],
});

// Ambiance « chaleur » (Amis, profils) : texte en Nunito, prénoms en Caveat.
const nunito = Nunito({
	variable: "--font-nunito",
	subsets: ["latin"],
	weight: ["400", "700", "800", "900"],
});
const caveat = Caveat({
	variable: "--font-caveat",
	subsets: ["latin"],
	weight: ["600"],
});

// Ambiances des six types : chargées seulement quand une page les affiche (pas de préchargement sur les autres pages).
const limelight = Limelight({ variable: "--font-limelight", subsets: ["latin"], weight: "400", preload: false });
const bebas = Bebas_Neue({ variable: "--font-bebas", subsets: ["latin"], weight: "400", preload: false });
const dmSerif = DM_Serif_Display({ variable: "--font-dm-serif", subsets: ["latin"], weight: "400", preload: false });
const vt323 = VT323({ variable: "--font-vt323", subsets: ["latin"], weight: "400", preload: false });
const dela = Dela_Gothic_One({ variable: "--font-dela", subsets: ["latin", "greek"], weight: "400", preload: false });
const shippori = Shippori_Mincho_B1({ variable: "--font-shippori", subsets: ["latin"], weight: ["700", "800"], preload: false });
const bangers = Bangers({ variable: "--font-bangers", subsets: ["latin"], weight: "400", preload: false });
const pressStart = Press_Start_2P({ variable: "--font-press-start", subsets: ["latin", "greek"], weight: "400", preload: false });
const bungee = Bungee({ variable: "--font-bungee", subsets: ["latin"], weight: "400", preload: false });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], preload: false });
// Le Ω de « Ωmnilog » (barre du haut) : la plupart des polices des pages n'ont pas de lettres grecques. On prend le Ω
// d'une police au dessin proche (sous-ensemble grec seulement, téléchargé uniquement là où il s'affiche).
const omegaManrope = Manrope({ variable: "--font-omega-manrope", subsets: ["greek"], weight: "800", preload: false });
const omegaLiterata = Literata({ variable: "--font-omega-literata", subsets: ["greek"], weight: "800", preload: false });
const omegaRounded = M_PLUS_Rounded_1c({ variable: "--font-omega-rounded", subsets: ["greek"], weight: "800", preload: false });
const omegaCondensed = Roboto_Condensed({ variable: "--font-omega-condensed", subsets: ["greek"], weight: "700", preload: false });
const omegaSerifDisplay = Noto_Serif_Display({ variable: "--font-omega-serif-display", subsets: ["greek"], weight: ["700", "800"], preload: false });
const omegaSerif = Noto_Serif({ variable: "--font-omega-serif", subsets: ["greek"], weight: "700", preload: false });
const omegaComic = Fira_Sans_Condensed({ variable: "--font-omega-comic", subsets: ["greek"], weight: "900", preload: false });
const omegaFonts = [omegaManrope, omegaLiterata, omegaRounded, omegaCondensed, omegaSerifDisplay, omegaSerif, omegaComic].map((f) => f.variable).join(" ");

const typeFonts = [playfair, bungee, limelight, bebas, dmSerif, vt323, dela, shippori, bangers, pressStart].map((f) => f.variable).join(" ");

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: {
		default: "Omnilog",
		template: "%s · Omnilog",
	},
	description: "Films, séries, animes, mangas et jeux vidéo : watchlists, progression et rappels au même endroit.",
	robots: { index: false, follow: false },
	// iPhone : l'app ajoutée à l'écran d'accueil s'ouvre en plein écran (nécessaire pour les notifications).
	appleWebApp: { capable: true, title: "Omnilog", statusBarStyle: "black" },
};

const INSTALL_PROMPT_SCRIPT =
	"window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__omnilogInstall=e;window.dispatchEvent(new Event('omnilog:installable'));});";

export const viewport: Viewport = {
	themeColor: "#0a0a0a",
};

/** Compte connecté, ou null (personne, ou erreur : la page s'affiche quand même). */
async function currentUser(): Promise<CurrentUser | null> {
	try {
		return await getCurrentUser();
	} catch {
		return null;
	}
}

export default async function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	const user = await currentUser();
	const theme = themeBootScript(user?.appearance ?? DEFAULT_APPEARANCE);
	// Nouveautés pas encore vues (pas pendant la visite guidée d'un nouveau compte, ni avant le choix du pseudo).
	const unseen = user && user.tourSeen && user.username ? unseenNotes(user.seenVersion, APP_VERSION) : [];
	return (
		// Le script ci-dessous pose le thème sur <html> avant l'affichage (data-page, data-ambiance, data-theme…).
		// Les polices sont déclarées sur <html> : les variables des ambiances (--display…) y sont lues.
		<html lang="fr" className={`${inter.variable} ${spaceGrotesk.variable} ${fraunces.variable} ${nunito.variable} ${caveat.variable} ${typeFonts} ${omegaFonts} ${geistMono.variable} overflow-x-clip`} data-theme="systeme" suppressHydrationWarning>
			<head>
				<script dangerouslySetInnerHTML={{ __html: theme }} />
				{/* Icône de l'onglet et de l'écran d'accueil iPhone : la couleur choisie dans Réglages (sombre par défaut). */}
				<link rel="icon" href={`/favicon-${user?.appIcon ?? "sombre"}.svg`} type="image/svg+xml" />
				<link rel="apple-touch-icon" href={`/icons/apple-touch-icon-${user?.appIcon ?? "sombre"}.png`} />
				{/*
				  Manifeste de l'app installable (src/app/manifest.webmanifest, avec l'icône choisie). Le navigateur le télécharge sans cookies par défaut :
				  derrière Cloudflare Access, il tombait sur la page de connexion. « use-credentials » envoie le cookie d'Access.
				*/}
				<link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
				{/* Chrome peut proposer l'installation avant que React ne démarre : on garde l'invitation dès le début. */}
				<script dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_SCRIPT }} />
			</head>
			<body className={`min-h-screen overflow-x-clip bg-neutral-950 pb-[calc(4rem+env(safe-area-inset-bottom))] text-white antialiased md:pb-0`}>
				<AppSetup />
				<Nav version={APP_VERSION} username={user?.username ?? null} photo={user?.avatarVersion ?? null} />
				{user && <WhatsNew unseen={unseen} latest={RELEASE_NOTES[0] ?? null} />}
				{children}
				<footer className="space-x-3 px-4 pb-6 pt-10 text-center text-xs text-white/30">
					<span>Omnilog v{APP_VERSION}</span>
					<Link href="/credits" className="hover:text-white/60">
						Crédits
					</Link>
					<Link href="/confidentialite" className="hover:text-white/60">
						Confidentialité
					</Link>
					<Link href="/idees" className="hover:text-white/60">
						Idées et réclamations
					</Link>
				</footer>
			</body>
		</html>
	);
}