import { handle } from "@/lib/server/http";
import { seedMeetUniversityWorkforce } from "@/lib/server/meetuniversity-seed";

export async function POST() {
  return handle(async () => seedMeetUniversityWorkforce());
}
