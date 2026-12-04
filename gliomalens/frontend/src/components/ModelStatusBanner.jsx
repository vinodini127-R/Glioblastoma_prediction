import { useHealth } from "@/hooks/useHealth";
import { Alert } from "@/components/ui/alert";

/** Tells the user honestly whether real predictions are available. */
export default function ModelStatusBanner({ className }) {
  const { health, offline } = useHealth();
  if (offline)
    return (
      <Alert variant="error" title="Backend not connected" className={className}>
        The GliomaLens API is not reachable, so no predictions can be made. Start it with <code className="rounded bg-white px-1">uvicorn app.main:app</code> in the backend folder.
      </Alert>
    );
  if (health && !health.model_loaded)
    return (
      <Alert variant="warning" title="Trained model not loaded" className={className}>
        {health.model_error} Uploads and previews work, but predictions are disabled until the model is available.
      </Alert>
    );
  return null;
}
