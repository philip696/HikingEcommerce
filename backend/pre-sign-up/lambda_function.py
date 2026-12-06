
def lambda_handler(event, context):
    # Demo store: confirm new accounts straight away so shoppers can sign in
    # without a verification code. Cognito still stores and checks passwords.
    event["response"]["autoConfirmUser"] = True
    if "email" in event["request"].get("userAttributes", {}):
        event["response"]["autoVerifyEmail"] = True
    return event
