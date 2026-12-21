#!/usr/bin/env bash
# Gera certificados FALSOS (CA própria) em todas as combinações de cifra de
# .pfx que aparecem em certificados A1. Saída: packages/core/test/fixtures/generated
# (fora do git). Requer OpenSSL 3 com o provider legacy (RC2).
set -euo pipefail
OPENSSL="${OPENSSL:-$(command -v /opt/homebrew/bin/openssl || command -v openssl)}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/packages/core/test/fixtures/generated"
rm -rf "$OUT" && mkdir -p "$OUT" && cd "$OUT"
SENHA='senha-de-teste'
SENHA_UTF8='señha-ção-ü'

cat > leaf.cnf <<'CNF'
[req]
distinguished_name = dn
prompt = no
[dn]
C = BR
O = ICP-Brasil
OU = Certificado PJ A1
CN = EMPRESA DE TESTE LTDA:12345678000195
[ext]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,nonRepudiation,keyEncipherment
extendedKeyUsage = clientAuth,emailProtection
subjectAltName = @san
[san]
otherName.0 = 2.16.76.1.3.4;OCTETSTRING:0101199012345678909000000000000000000000000000
otherName.1 = 2.16.76.1.3.2;PRINTABLESTRING:FULANO DE TAL
otherName.2 = 2.16.76.1.3.3;PRINTABLESTRING:12345678000195
otherName.3 = 2.16.76.1.3.7;PRINTABLESTRING:000000000000
email.0 = teste@example.com
CNF

# e-CPF: CPF do titular no 2.16.76.1.3.1 e campos de PJ ausentes.
cat > ecpf.cnf <<'CNF'
[req]
distinguished_name = dn
prompt = no
[dn]
C = BR
O = ICP-Brasil
OU = Certificado PF A1
CN = FULANA DE TESTE:98765432100
[ext]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,nonRepudiation,keyEncipherment
extendedKeyUsage = clientAuth,emailProtection
subjectAltName = @san
[san]
otherName.0 = 2.16.76.1.3.1;PRINTABLESTRING:0202198598765432100000000000000000000000000000
otherName.1 = 2.16.76.1.3.6;PRINTABLESTRING:000000000000
CNF

$OPENSSL req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 3650 \
  -subj "/C=BR/O=AC Falsa de Teste/CN=AC FALSA RAIZ" 2>/dev/null
$OPENSSL req -newkey rsa:2048 -nodes -keyout leaf.key -out leaf.csr -config leaf.cnf 2>/dev/null
$OPENSSL x509 -req -in leaf.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out leaf.crt \
  -days 365 -extfile leaf.cnf -extensions ext 2>/dev/null
cat leaf.crt ca.crt > chain.crt
$OPENSSL req -newkey rsa:2048 -nodes -keyout ecpf.key -out ecpf.csr -config ecpf.cnf 2>/dev/null
$OPENSSL x509 -req -in ecpf.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out ecpf.crt \
  -days 365 -extfile ecpf.cnf -extensions ext 2>/dev/null
# Certificado de servidor para o simulador da SEFIN (localhost), da mesma AC falsa.
cat > servidor.cnf <<'CNF'
[ext]
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1
CNF
$OPENSSL req -newkey rsa:2048 -nodes -keyout servidor.key -out servidor.csr -subj "/CN=localhost" 2>/dev/null
$OPENSSL x509 -req -in servidor.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out servidor.crt \
  -days 365 -extfile servidor.cnf -extensions ext 2>/dev/null
mkdir -p outros
$OPENSSL pkcs12 -export -inkey ecpf.key -in ecpf.crt -passout "pass:$SENHA" -out outros/ecpf.pfx

p12() { # nome senha [opções extras do openssl pkcs12 -export]
  local name="$1" pass="$2"; shift 2
  $OPENSSL pkcs12 -export -inkey leaf.key -in leaf.crt -certfile ca.crt -name teste \
    -passout "pass:$pass" -out "$name.pfx" "$@"
}
p12 moderno-aes256-sha256   "$SENHA"
p12 aes128-sha1-prf         "$SENHA" -keypbe aes-128-cbc -certpbe aes-128-cbc -macalg sha1
p12 legado-3des-rc2-40      "$SENHA" -legacy
p12 rc2-128                 "$SENHA" -legacy -certpbe PBE-SHA1-RC2-128 -keypbe PBE-SHA1-RC2-128
p12 3des-3des               "$SENHA" -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1
p12 3des-2chaves            "$SENHA" -legacy -keypbe PBE-SHA1-2DES -certpbe PBE-SHA1-3DES
p12 certificados-abertos    "$SENHA" -certpbe NONE
p12 tudo-aberto             "$SENHA" -certpbe NONE -keypbe NONE
p12 sem-mac                 "$SENHA" -nomac
p12 mac-sha512              "$SENHA" -macalg sha512
p12 senha-vazia             ""
p12 senha-vazia-legado      "" -legacy
p12 senha-utf8              "$SENHA_UTF8"
p12 senha-utf8-legado       "$SENHA_UTF8" -legacy
# Só a chave e o certificado da folha, sem cadeia.
$OPENSSL pkcs12 -export -inkey leaf.key -in leaf.crt -passout "pass:$SENHA" -out sem-cadeia.pfx

cat > manifest.json <<JSON
{
  "senha": "$SENHA",
  "senhaUtf8": "$SENHA_UTF8",
  "cnpj": "12345678000195",
  "cpfResponsavel": "12345678909",
  "ecpfCpf": "98765432100",
  "fingerprint256": "$($OPENSSL x509 -in leaf.crt -noout -fingerprint -sha256 | cut -d= -f2)"
}
JSON
rm -f leaf.csr ecpf.csr ca.srl
echo "fixtures em $OUT: $(ls *.pfx | wc -l | tr -d ' ') arquivos .pfx"
