
def lambda_handler(event, context):
    should_fail = event.get("paymentShouldFail", False)

    if should_fail:
        return {
            **event,
            "paymentSuccessful": False,
            "reason": "Simulated payment failure"
        }

    return {
        **event,
        "paymentSuccessful": True,
        "message": "Simulated payment successful"
    }
