import { materialsResponseSchema, materialsUploadSchema, type MaterialsResponse, type MaterialsUpload } from '@edumind/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, errorFromResponse, networkMessage } from './api';
import { invalidateDomains } from './queries';

const key = (subjectId: number) => ['materials', subjectId] as const;

/** Lista os materiais da disciplina; enquanto algum estiver sendo lido para o Tutor, consulta de novo a cada ~2 s. */
export function useMaterials(subjectId: number) {
  return useQuery({
    queryKey: key(subjectId),
    queryFn: ({ signal }) => api.get(`/subjects/${subjectId}/materials`, materialsResponseSchema, signal),
    refetchInterval: (q) => ((q.state.data as MaterialsResponse | undefined)?.items.some((m) => m.status === 'pending') ? 2000 : false),
  });
}

/** Envia o .zip (corpo = o próprio arquivo). Erros viram `ApiError` com a mensagem da API. */
export function useUploadMaterials(subjectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<MaterialsUpload> => {
      let res: Response;
      try {
        res = await fetch(`/api/subjects/${subjectId}/materials`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/zip' },
          body: file,
        });
      } catch {
        throw new ApiError(0, 'network', networkMessage('POST'));
      }
      if (!res.ok) throw await errorFromResponse(res);
      const parsed = materialsUploadSchema.safeParse(await res.json());
      if (!parsed.success) throw new ApiError(res.status, 'contract_mismatch', 'O servidor respondeu em um formato inesperado.');
      return parsed.data;
    },
    onSettled: () => void invalidateDomains(qc, ['materials']),
  });
}

export function useDeleteMaterial(subjectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/materials/${id}`),
    onSettled: () => void invalidateDomains(qc, ['materials']),
  });
}

export function useDeleteAllMaterials(subjectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del(`/subjects/${subjectId}/materials`),
    onSettled: () => void invalidateDomains(qc, ['materials']),
  });
}
