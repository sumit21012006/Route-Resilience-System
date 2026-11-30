"""
Groq API client for the Urban Planning Copilot.
"""
import os
import logging
from typing import List, Dict

logger = logging.getLogger(__name__)

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
GROQ_MODEL = os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL)

# Ordered preference when auto-selecting or falling back from a deprecated/inaccessible model.
_PREFERRED_CHAT_MODELS = (
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
)
_EXCLUDED_MODEL_KEYWORDS = ("whisper", "orpheus", "guard", "safeguard", "tts")
_cached_working_model: str | None = None


def _is_model_not_found(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "model_not_found" in msg or ("404" in msg and "model" in msg)


async def _pick_available_model(client, failed_model: str) -> str:
    """Query Groq's accessible models for this key and select the best chat replacement."""
    models_resp = await client.models.list()
    available = {m.id for m in (models_resp.data or []) if getattr(m, "id", None)}
    for candidate in _PREFERRED_CHAT_MODELS:
        if candidate != failed_model and candidate in available:
            return candidate
    for model_id in sorted(available):
        if model_id != failed_model and not any(k in model_id.lower() for k in _EXCLUDED_MODEL_KEYWORDS):
            return model_id
    raise RuntimeError(
        f"Configured Groq model '{failed_model}' is unavailable and no compatible chat model "
        f"was found in this account ({sorted(available)})."
    )


async def groq_chat(system: str, messages: List[Dict[str, str]]) -> str:
    """
    Send a chat completion request to the Groq API.

    Args:
        system:   System prompt string.
        messages: List of {"role": "user"|"assistant", "content": str} dicts.

    Returns:
        The assistant's reply as a string.

    Raises:
        RuntimeError if the API key is not set or the request fails.
    """
    global _cached_working_model

    api_key = os.getenv("GROQ_API_KEY", GROQ_API_KEY).strip()
    if not api_key:
        raise RuntimeError("GROQ_API_KEY environment variable is not set. "
                           "Please add it to your .env file.")

    try:
        from groq import AsyncGroq
    except ImportError:
        raise RuntimeError("groq package not installed. Run: pip install groq")

    full_messages = [{"role": "system", "content": system}] + messages

    # Truncate messages if context is too long
    full_messages = _trim_messages(full_messages, max_chars=20_000)

    configured = os.getenv("GROQ_MODEL", "").strip()
    model_to_use = configured or _cached_working_model or DEFAULT_GROQ_MODEL

    async with AsyncGroq(api_key=api_key) as client:
        try:
            response = await client.chat.completions.create(
                model=model_to_use,
                messages=full_messages,
                max_tokens=2048,
                temperature=0.3,   # lower temperature for grounded, factual answers
            )
        except Exception as exc:
            if not _is_model_not_found(exc):
                raise
            fallback = await _pick_available_model(client, model_to_use)
            logger.warning(
                "Groq model '%s' is unavailable (%s); falling back to '%s'.",
                model_to_use,
                exc,
                fallback,
            )
            _cached_working_model = fallback
            response = await client.chat.completions.create(
                model=fallback,
                messages=full_messages,
                max_tokens=2048,
                temperature=0.3,
            )

    reply = response.choices[0].message.content or ""
    tokens = getattr(getattr(response, "usage", None), "total_tokens", 0)
    logger.info(f"Groq response ({_cached_working_model or model_to_use}): {len(reply)} chars, tokens used: {tokens}")
    return reply


def _trim_messages(messages: List[Dict], max_chars: int) -> List[Dict]:
    """
    Trim the message list from the oldest user/assistant messages if the total
    character count exceeds max_chars. Always preserves the system message and
    the most recent user message.
    """
    total = sum(len(m["content"]) for m in messages)
    if total <= max_chars:
        return messages

    system_msgs = [m for m in messages if m["role"] == "system"]
    other_msgs  = [m for m in messages if m["role"] != "system"]

    # Drop oldest messages until within budget
    while other_msgs and sum(len(m["content"]) for m in system_msgs + other_msgs) > max_chars:
        other_msgs.pop(0)

    return system_msgs + other_msgs
