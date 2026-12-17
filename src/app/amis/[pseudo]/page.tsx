// Profil d'un autre membre (/amis/<pseudo>) ; le tien est sur /profil.
import type { Metadata } from "next";
import { ProfileScreen } from "@/components/friends/ProfileScreen";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ pseudo: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decode((await params).pseudo) };
}

export default async function MemberProfile({ params, searchParams }: Props) {
  return <ProfileScreen pseudo={(await params).pseudo} searchParams={await searchParams} />;
}
