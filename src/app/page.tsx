import { getCurrentAdmin } from "@/lib/auth";
import { getVietnamDateString } from "@/lib/shift-calculator";
import { DutyApp } from "@/components/DutyApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [admin] = await Promise.all([getCurrentAdmin()]);
  const todayVN = getVietnamDateString();

  return <DutyApp initialDate={todayVN} initialAdmin={admin} />;
}
