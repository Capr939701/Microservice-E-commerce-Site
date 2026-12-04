import { Component } from "react";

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
        <div className="container">
          <div className="empty-card">
            <h2>Something went wrong</h2>
            <p className="muted">An unexpected error occurred while rendering this view.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.assign("/shop")}
            >
              Return to Shop
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
