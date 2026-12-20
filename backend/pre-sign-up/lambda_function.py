import json
import logging
import os

import boto3
from botocore.config import Config

logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Cognito gives a trigger 5 seconds, so SNS gets short timeouts and no retries.
sns = boto3.client("sns", config=Config(connect_timeout=2, read_timeout=2, retries={"max_attempts": 1}))


def subscribe_to_receipts(email):
    """Subscribe the shopper's email to their own purchase receipts.

    The filter policy means they only get messages tagged with their email,
    never other shoppers' receipts or the per-order ops notifications. SNS
    emails them a confirmation link first. Best effort: a failure never
    blocks sign-up.
    """
    topic = os.environ.get("SNS_TOPIC_ARN")
    if not topic or not email:
        return
    try:
        sns.subscribe(
            TopicArn=topic,
            Protocol="email",
            Endpoint=email,
            Attributes={"FilterPolicy": json.dumps({"shopper": [email]})},
        )
    except Exception:  # noqa: BLE001 - sign-up must not fail over email
        logger.exception("Could not subscribe a new shopper to receipts")


def lambda_handler(event, context):
    # Demo store: confirm new accounts straight away so shoppers can sign in
    # without a verification code. Cognito still stores and checks passwords.
    event["response"]["autoConfirmUser"] = True
    email = event["request"].get("userAttributes", {}).get("email")
    if email:
        event["response"]["autoVerifyEmail"] = True
        subscribe_to_receipts(email.strip().lower())
    return event
