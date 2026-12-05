import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import * as assignmentsApi from '../api/assignments.api'
import * as recurringApi from '../api/recurring.api'
import { announce } from '../lib/queryInvalidation'

export function useAssignments() {
  const queryClient = useQueryClient()

  const {
    data: assignments = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['assignments'],
    queryFn: assignmentsApi.getAll,
  })

  const createMutation = useMutation({
    mutationFn: assignmentsApi.create,
    onSuccess: () => announce(queryClient, 'choreCreated'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Parameters<typeof assignmentsApi.update>[1] }) =>
      assignmentsApi.update(id, data),
    onSuccess: () => announce(queryClient, 'choreUpdated'),
  })

  const completeMutation = useMutation({
    mutationFn: assignmentsApi.complete,
    onSuccess: () => announce(queryClient, 'choreCompleted'),
  })

  const completeRecurringMutation = useMutation({
    mutationFn: recurringApi.complete,
    onSuccess: () => announce(queryClient, 'choreCompleted'),
  })

  const uncompleteMutation = useMutation({
    mutationFn: assignmentsApi.uncomplete,
    onSuccess: () => announce(queryClient, 'choreReverted'),
  })

  const deleteMutation = useMutation({
    mutationFn: assignmentsApi.delete_,
    onSuccess: () => announce(queryClient, 'choreDeleted'),
  })

  return {
    assignments,
    isLoading,
    error,
    createAssignment: (data: Parameters<typeof assignmentsApi.create>[0]) =>
      createMutation.mutateAsync(data),
    isCreating: createMutation.isPending,
    updateAssignment: (id: number, data: Parameters<typeof assignmentsApi.update>[1]) =>
      updateMutation.mutateAsync({ id, data }),
    isUpdating: updateMutation.isPending,
    completeAssignment: (id: number, type?: 'REGULAR' | 'RECURRING') => {
      if (type === 'RECURRING') {
        return completeRecurringMutation.mutateAsync(id)
      }
      return completeMutation.mutateAsync(id)
    },
    isCompleting: completeMutation.isPending || completeRecurringMutation.isPending,
    uncompleteAssignment: (id: number) => uncompleteMutation.mutateAsync(id),
    isUncompleting: uncompleteMutation.isPending,
    deleteAssignment: (id: number) => deleteMutation.mutateAsync(id),
    isDeleting: deleteMutation.isPending,
  }
}
