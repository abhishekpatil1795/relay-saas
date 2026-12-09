# Script access

In **Team members**, open **API tokens** and generate a token. Copy it when it appears. A token expires after 30 days and uses the current role of its creator within that workspace. Revoking it or removing its creator from the workspace invalidates it.

```sh
curl --fail-with-body \
  -H "Authorization: Bearer $RELAY_TOKEN" \
  "$RELAY_ORIGIN/api/v1/tasks?workspace=$RELAY_WORKSPACE"
```

Tokens are accepted for task and export routes. The token substitutes for both a browser session cookie and the browser Origin header. Task PATCH and DELETE still require the task's version in `If-Match`. Keep tokens out of source files and logs. Use HTTPS when accessing Relay remotely.
