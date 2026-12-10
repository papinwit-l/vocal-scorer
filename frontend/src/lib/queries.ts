import { QueryClient, useMutation, useQuery } from '@tanstack/react-query'
import { createJob, getHealth, getModes, listJobs } from './api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Local backend: fail fast and let each query decide how to retry.
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

const OFFLINE_RETRY_MS = 3000

/** Backend health. Polls every 3 s while the backend is offline, then stops. */
export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => getHealth(signal),
    retry: false,
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === 'error' ? OFFLINE_RETRY_MS : false),
  })
}

/** Accuracy modes available on this PC, with time factors for estimates. */
export function useModes() {
  return useQuery({
    queryKey: ['system', 'modes'],
    queryFn: ({ signal }) => getModes(signal),
    staleTime: Infinity,
  })
}

/** Past and running takes, newest first. Polls while any take is still processing. */
export function useJobs() {
  return useQuery({
    queryKey: ['jobs'],
    queryFn: ({ signal }) => listJobs(signal),
    select: (jobs) => [...jobs].sort((a, b) => b.created.localeCompare(a.created)),
    refetchInterval: (query) =>
      query.state.data?.some((j) => j.status === 'queued' || j.status === 'running') ? 2000 : false,
  })
}

/** Upload a take; refreshes the take list on success. */
export function useCreateJob() {
  return useMutation({
    mutationFn: createJob,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['jobs'] }),
  })
}
