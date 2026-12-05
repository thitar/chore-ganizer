import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import * as overdueApi from '../api/overdue.api'
import { announce } from '../lib/queryInvalidation'

export function useOverdue() {
  const queryClient = useQueryClient()

  const {
    data: overdue = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['overdue'],
    queryFn: overdueApi.getOverdue,
  })

  const cancelMutation = useMutation({
    mutationFn: ({ id, type, penalty }: { id: number; type: 'REGULAR' | 'RECURRING'; penalty: number }) =>
      overdueApi.cancelOverdue(id, type, penalty),
    onSuccess: (data) =>
      announce(queryClient, (data.penaltyPoints ?? 0) > 0 ? 'choreCancelledWithPenalty' : 'choreCancelled'),
  })

  const rescheduleMutation = useMutation({
    mutationFn: ({ id, dueDate }: { id: number; dueDate: string }) =>
      overdueApi.rescheduleOverdue(id, dueDate),
    onSuccess: () => announce(queryClient, 'choreRescheduled'),
  })

  return {
    overdue,
    isLoading,
    error,
    cancelChore: (id: number, type: 'REGULAR' | 'RECURRING', penalty: number) =>
      cancelMutation.mutateAsync({ id, type, penalty }),
    isCancelling: cancelMutation.isPending,
    rescheduleChore: (id: number, dueDate: string) => rescheduleMutation.mutateAsync({ id, dueDate }),
    isRescheduling: rescheduleMutation.isPending,
  }
}
