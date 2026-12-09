// The only module that talks to the backend (see docs/structure.md).

export type Health = {
  status: 'ok'
  version: string
  python: string
  model_ready: boolean
  device: 'gpu' | 'cpu'
  gpu_name: string | null
  torch_cuda: boolean
  onnx_cuda: boolean
}

export async function getHealth(signal?: AbortSignal): Promise<Health> {
  const res = await fetch('/api/health', { signal })
  if (!res.ok) throw new Error(`Backend answered ${res.status}`)
  return res.json() as Promise<Health>
}
