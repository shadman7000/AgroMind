import { auth } from "@/auth";
import { privateJson } from "@/lib/apiResponse";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return privateJson({ error: "Unauthorized" }, 401);
  }

  return privateJson({
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image,
  });
}
