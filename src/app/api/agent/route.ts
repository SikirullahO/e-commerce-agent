import { handleAgentRequest } from "@/lib/agent-route";

export async function POST(request: Request) {
  return handleAgentRequest(request, "shopping");
}
