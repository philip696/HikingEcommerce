"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { readonly onError: () => void; readonly children: ReactNode };
type State = { readonly failed: boolean };

/** Catches a 3D render error so the static backdrop shows instead. */
export class SceneBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn("Mountain backdrop: 3D scene failed, showing the static backdrop.", error, info.componentStack);
    this.props.onError();
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
