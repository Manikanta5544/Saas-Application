// Minimal request/response shapes of the Vercel Node runtime. Declared locally so the
// project does not depend on @vercel/node (its dependency tree carries open advisories).
export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): ApiResponse;
  send(body: unknown): ApiResponse;
  end(): ApiResponse;
  setHeader(name: string, value: string | number | readonly string[]): ApiResponse;
}

export type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void> | void;
