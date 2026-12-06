"""A small in-process interpreter for statemachine/order-workflow.asl.json.

Used by the unit tests and the local dev server so the real definition and the
real Lambda handlers run together without AWS. It supports the subset of the
Amazon States Language the workflow uses: Task, Choice (BooleanEquals), Pass
(Parameters), Succeed, Retry (attempt counts only, no waiting) and Catch
with ResultPath.
"""

import copy
import json
import logging
import re
from pathlib import Path
from typing import Any, Callable

DEFINITION_PATH = Path(__file__).resolve().parent.parent / "statemachine" / "order-workflow.asl.json"

# Substitution variable in the definition -> Lambda folder name.
SUBSTITUTIONS = {
    "ValidateOrderArn": "validate-order",
    "CreateOrderArn": "create-order",
    "CheckInventoryArn": "check-inventory",
    "SimulatePaymentArn": "simulate-payment",
    "ConfirmOrderArn": "confirm-order",
    "FailOrderArn": "fail-order",
    "SendNotificationArn": "send-notificatioin",
}

Handler = Callable[[dict, Any], dict]
logger = logging.getLogger(__name__)
MAX_STEPS = 50


def load_definition(path: Path = DEFINITION_PATH) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _get_path(data: Any, path: str) -> Any:
    if path == "$":
        return data
    if not path.startswith("$."):
        raise ValueError(f"Unsupported path {path}")
    value = data
    for part in path[2:].split("."):
        if not isinstance(value, dict) or part not in value:
            raise KeyError(f"States.Runtime: path {path} not found")
        value = value[part]
    return value


def _set_path(data: dict, path: str, value: Any) -> dict:
    if path == "$":
        return value
    result = copy.deepcopy(data)
    result[path[2:]] = value
    return result


def _parameters(template: dict, data: Any) -> dict:
    out: dict = {}
    for key, value in template.items():
        if key.endswith(".$"):
            out[key[:-2]] = _get_path(data, value)
        elif isinstance(value, dict):
            out[key] = _parameters(value, data)
        else:
            out[key] = value
    return out


def _choice(state: dict, data: dict) -> str:
    for rule in state["Choices"]:
        try:
            actual = _get_path(data, rule["Variable"])
        except KeyError:
            continue
        if "BooleanEquals" in rule and actual is rule["BooleanEquals"]:
            return rule["Next"]
    if "Default" not in state:
        raise RuntimeError("States.NoChoiceMatched")
    return state["Default"]


def _error_name(err: Exception) -> str:
    return type(err).__name__


def _call_with_retry(handler: Handler, data: Any, retriers: list[dict], state_name: str) -> Any:
    attempts: dict[int, int] = {}
    while True:
        try:
            return handler(copy.deepcopy(data), None)
        except Exception as err:  # noqa: BLE001
            error = _error_name(err)
            logger.warning("State %s raised %s: %s", state_name, error, err)
            index = next(
                (i for i, r in enumerate(retriers)
                 if error in r["ErrorEquals"] or "States.ALL" in r["ErrorEquals"]),
                None,
            )
            if index is None or attempts.get(index, 0) >= retriers[index].get("MaxAttempts", 3):
                raise
            attempts[index] = attempts.get(index, 0) + 1


def run(definition: dict, handlers: dict[str, Handler], execution_input: dict) -> dict:
    """Run one execution. Returns {status, output} like StartSyncExecution."""
    data: Any = copy.deepcopy(execution_input)
    name = definition["StartAt"]
    for _ in range(MAX_STEPS):
        state = definition["States"][name]
        kind = state["Type"]
        if kind == "Succeed":
            return {"status": "SUCCEEDED", "output": data}
        if kind == "Pass":
            data = _parameters(state["Parameters"], data) if "Parameters" in state else data
            name = state["Next"]
            continue
        if kind == "Choice":
            name = _choice(state, data)
            continue
        if kind != "Task":
            raise ValueError(f"Unsupported state type {kind}")

        match = re.fullmatch(r"\$\{(\w+)\}", state["Resource"])
        if not match:
            raise ValueError(f"Unknown resource {state['Resource']}")
        handler = handlers[SUBSTITUTIONS[match.group(1)]]
        try:
            data = _call_with_retry(handler, data, state.get("Retry", []), name)
            name = state["Next"]
        except Exception as err:  # noqa: BLE001 - mirrors Step Functions catching
            error = _error_name(err)
            catcher = next(
                (c for c in state.get("Catch", [])
                 if error in c["ErrorEquals"] or "States.ALL" in c["ErrorEquals"]),
                None,
            )
            if catcher is None:
                return {"status": "FAILED", "error": error, "cause": str(err)}
            data = _set_path(data, catcher.get("ResultPath", "$"), {"Error": error, "Cause": str(err)})
            name = catcher["Next"]
    return {"status": "FAILED", "error": "States.Runtime", "cause": "Too many steps"}
