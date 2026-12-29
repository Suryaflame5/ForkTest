import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ForkTestWorkspace } from "@/components/ForkTestWorkspace";

export default function HomePage() {
  return (
    <ErrorBoundary>
      <ForkTestWorkspace />
    </ErrorBoundary>
  );
}
