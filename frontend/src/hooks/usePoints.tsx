import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import * as pointsApi from '../api/points.api'
import { announce } from '../lib/queryInvalidation'

export function useMyPoints() {
  return useQuery({
    queryKey: ['points', 'me'],
    queryFn: pointsApi.getMyPoints,
  })
}

export function useUserPoints(userId: number | null) {
  return useQuery({
    queryKey: ['points', 'user', userId],
    queryFn: () => pointsApi.getUserPoints(userId!),
    enabled: userId !== null,
  })
}

export function useAdjustPoints() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, amount, reason }: { userId: number; amount: number; reason: string }) =>
      pointsApi.adjustPoints(userId, amount, reason),
    onSuccess: () => announce(queryClient, 'pointsAdjusted'),
  })
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['points', 'leaderboard'],
    queryFn: pointsApi.getLeaderboard,
  })
}

export function useWeeklyPoints() {
  return useQuery({
    queryKey: ['points', 'weekly'],
    queryFn: pointsApi.getWeeklyPoints,
  })
}

export function usePointsStats(from?: string, to?: string) {
  return useQuery({
    queryKey: ['points', 'stats', from ?? null, to ?? null],
    queryFn: () => pointsApi.getPointsStats(from, to),
  })
}

export function useGamification() {
  return useQuery({
    queryKey: ['points', 'gamification'],
    queryFn: pointsApi.getMyGamification,
  })
}
