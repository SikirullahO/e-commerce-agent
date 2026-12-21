import { handleAgentHistory, handleAgentRequest } from "@/lib/agent-route";

export async function GET() {
  return handleAgentHistory("seller");
}

export async function POST(request: Request) {
  return handleAgentRequest(request, "seller");
}
