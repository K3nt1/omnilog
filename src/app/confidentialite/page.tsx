import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Confidentialité" };

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="space-y-2 text-white/80">{children}</div>
    </section>
  );
}

/** Confidentialité : ce qu'Omnilog garde, où, pourquoi, et comment l'exporter ou le supprimer. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <h1 className="text-3xl font-bold">Confidentialité</h1>
      <p className="text-white/70">
        Omnilog est un site personnel, ouvert sur invitation à quelques amis. Rien n&apos;est vendu, partagé avec des annonceurs ni
        utilisé à d&apos;autres fins que de faire marcher le site.
      </p>
      <Block title="Ce qui est gardé">
        <ul className="list-disc space-y-1 pl-5">
          <li>Ton email (pour te reconnaître à la connexion) et ton pseudo.</li>
          <li>Ta bibliothèque, ton journal, tes notes et critiques, tes tags, tes plateformes, tes rappels, ton focus et tes réglages.</li>
          <li>Les abonnements aux notifications de tes appareils, et les notifications en attente.</li>
          <li>
            Pour l&apos;administrateur seulement : le nombre d&apos;appels aux services de fiches (TMDB, IGDB…) par compte et par raison
            (recherche, import…), pour surveiller les limites d&apos;usage.
          </li>
          <li>Ta demande d&apos;accès (email, pseudo, message), qui reste visible de l&apos;administrateur.</li>
          <li>Tes idées et réclamations (page « Idées et réclamations »), lues par l&apos;administrateur.</li>
        </ul>
      </Block>
      <Block title="Qui voit quoi">
        <p>
          L&apos;administrateur du site (son créateur) peut techniquement lire la base de données. Ton email n&apos;est jamais montré aux
          autres comptes. Le partage avec tes amis (activité, bibliothèque, critiques) arrive bientôt, avec des réglages pour masquer
          ce que tu veux.
        </p>
      </Block>
      <Block title="Où">
        <p>
          Chez Cloudflare (hébergement, base de données, connexion par Cloudflare Access). Tes recherches et les fiches que tu ouvres
          passent par les services de fiches (voir{" "}
          <Link href="/credits" className="text-sky-300 hover:underline">
            Crédits
          </Link>
          ) ; ils reçoivent la recherche, jamais ton identité.
        </p>
      </Block>
      <Block title="Cookies">
        <p>Seulement celui de connexion de Cloudflare Access, et quelques préférences d&apos;affichage gardées dans ton navigateur.</p>
      </Block>
      <Block title="Exporter ou supprimer">
        <p>
          Dans{" "}
          <Link href="/profil/reglages" className="text-sky-300 hover:underline">
            Profil → Réglages du profil
          </Link>{" "}
          : « Exporter mes données » télécharge tout dans un fichier JSON ; « Supprimer mon compte » efface définitivement tes données et
          ton accès. Les œuvres que tu as ajoutées à la main restent pour ceux qui les ont, sans ton nom.
        </p>
      </Block>
    </main>
  );
}
