import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button";
import { secretSetKeys } from "../secret-set-queries";

export const SecretSetDone = ({ tenantId, secretSetId }: { tenantId: string; secretSetId: string }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return (
    <Button
      className="justify-self-start max-sm:h-12 max-sm:w-full"
      onClick={() => {
        void queryClient.invalidateQueries({ queryKey: secretSetKeys.detail(tenantId, secretSetId) });
        void queryClient.invalidateQueries({ queryKey: secretSetKeys.all(tenantId) });
        void navigate({ to: "/t/$tenantId/secrets/$secretSetId", params: { tenantId, secretSetId } });
      }}
    >
      Done
    </Button>
  );
};
