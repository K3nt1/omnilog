// Ancienne adresse de « Mon compte » : c'est maintenant Profil → Réglages du profil.
import { permanentRedirect } from "next/navigation";

export default function OldAccount() {
  permanentRedirect("/profil/reglages");
}
