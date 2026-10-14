#!/bin/sh
# 诊断：管理台登录 + 客户端插件版本
PW=$(tr -d '\r\n' < /opt/dsh-relay/data/admin-password)
printf '{"password":"%s"}' "$PW" > /tmp/pw.json
echo "--- login ---"
curl -s -c /tmp/adm.txt -X POST http://127.0.0.1:8443/__relay/admin/api/login \
  -H 'content-type: application/json' --data @/tmp/pw.json
echo
echo "--- overview clients ---"
curl -s -b /tmp/adm.txt http://127.0.0.1:8443/__relay/admin/api/overview > /tmp/ov.json
python3 - <<'EOF'
import json
d = json.load(open('/tmp/ov.json'))
for c in d.get('clients', []):
    i = c.get('identity') or {}
    print(c['id'], '| plugin:', i.get('version'), '| os:', i.get('os'), '| dsh-host:', i.get('hostname'))
EOF
