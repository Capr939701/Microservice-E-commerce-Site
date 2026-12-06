import { Component } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "./ui/Button";
import { EmptyState } from "./ui/EmptyState";

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="container" style={{ paddingTop: "var(--space-12)" }}>
          <EmptyState
            icon={AlertTriangle}
            title="Something went wrong"
            description="An unexpected error occurred while rendering this view."
            action={
              <Button variant="primary" onClick={() => window.location.assign("/shop")}>
                Return to Shop
              </Button>
            }
          />
        </div>
      );
    }
    return this.props.children;
  }
}
