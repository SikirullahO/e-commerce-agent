import { handleAgentHistory, handleAgentRequest } from "@/lib/agent-route";

export async function GET() {
  return handleAgentHistory("shopping");
}

export async function POST(request: Request) {
  return handleAgentRequest(request, "shopping");
}
