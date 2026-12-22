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

# Revogação (LCR e OCSP), numa cadeia própria: raiz -> AC intermediária -> folhas.
# A LCR e as respostas OCSP saem do próprio OpenSSL (`openssl ca` e `openssl
# ocsp`), uma implementação independente da do SDK. Os endereços nas extensões
# são fictícios: os testes respondem por eles.
mkdir -p revogacao && (
  cd revogacao
  cat > ca.cnf <<'CNF'
[ca]
default_ca = ac
[ac]
dir = .
database = $dir/index.txt
new_certs_dir = $dir/emitidos
serial = $dir/serial
crlnumber = $dir/crlnumber
default_md = sha256
default_days = 3650
default_crl_days = 3650
policy = livre
unique_subject = no
copy_extensions = none
[livre]
commonName = supplied
[raiz]
basicConstraints = critical,CA:TRUE
keyUsage = critical,keyCertSign,cRLSign
[inter]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
crlDistributionPoints = URI:http://lcr.teste/raiz.crl
[folha]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
authorityInfoAccess = OCSP;URI:http://ocsp.teste/inter
crlDistributionPoints = URI:http://lcr.teste/inter.crl
[folha-gemea]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
crlDistributionPoints = URI:http://lcr.teste/gemea.crl
[respondedor]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = OCSPSigning
CNF
  novo() { rm -rf emitidos index.txt* serial* crlnumber*; mkdir emitidos; : > index.txt; echo 1000 > serial; echo 1000 > crlnumber; }
  emitir() { # nome cn ac seção
    $OPENSSL req -newkey rsa:2048 -nodes -keyout "$1.key" -out "$1.csr" -subj "/CN=$2" 2>/dev/null
    $OPENSSL ca -batch -config ca.cnf -cert "$3.crt" -keyfile "$3.key" -in "$1.csr" -out "$1.crt" -extensions "$4" -notext 2>/dev/null
    rm -f "$1.csr"
  }
  $OPENSSL req -x509 -newkey rsa:2048 -nodes -keyout raiz.key -out raiz.crt -days 3650 -subj "/CN=RAIZ DE TESTE DA REVOGACAO" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
  novo
  emitir inter "AC INTERMEDIARIA DE TESTE" raiz inter
  $OPENSSL ca -gencrl -config ca.cnf -cert raiz.crt -keyfile raiz.key -out raiz.crl.pem 2>/dev/null
  novo
  emitir bom bom.nfse.gov.br inter folha
  emitir revogado revogado.nfse.gov.br inter folha
  emitir respondedor "RESPONDEDOR OCSP DE TESTE" inter respondedor
  $OPENSSL ca -config ca.cnf -cert inter.crt -keyfile inter.key -revoke revogado.crt -crl_reason keyCompromise 2>/dev/null
  $OPENSSL ca -gencrl -config ca.cnf -cert inter.crt -keyfile inter.key -out inter.crl.pem 2>/dev/null
  # Emitido pela AC, mas fora do índice: o OCSP responde "unknown".
  $OPENSSL req -newkey rsa:2048 -nodes -keyout desconhecido.key -out desconhecido.csr -subj "/CN=desconhecido.nfse.gov.br" 2>/dev/null
  $OPENSSL x509 -req -in desconhecido.csr -CA inter.crt -CAkey inter.key -set_serial 0x7777 -days 3650 \
    -extfile ca.cnf -extensions folha -out desconhecido.crt 2>/dev/null
  rm -f desconhecido.csr
  # AC gêmea: mesmo DN da intermediária, outra chave; a folha dela tem o mesmo
  # número de série da "bom" e está revogada (o cache não pode confundir as duas).
  cp index.txt index-inter.txt && cp serial serial-inter
  novo
  emitir gemea "AC INTERMEDIARIA DE TESTE" raiz inter
  novo
  emitir gemeo gemeo.nfse.gov.br gemea folha-gemea
  $OPENSSL ca -config ca.cnf -cert gemea.crt -keyfile gemea.key -revoke gemeo.crt -crl_reason keyCompromise 2>/dev/null
  $OPENSSL ca -gencrl -config ca.cnf -cert gemea.crt -keyfile gemea.key -out gemea.crl.pem 2>/dev/null
  mv index-inter.txt index.txt && rm -f index.txt.attr serial-inter
  for c in raiz inter gemea; do $OPENSSL crl -in "$c.crl.pem" -outform DER -out "$c.crl"; rm "$c.crl.pem"; done
  for c in bom revogado desconhecido; do
    $OPENSSL ocsp -issuer inter.crt -cert "$c.crt" -no_nonce -reqout "req-$c.der" 2>/dev/null
    $OPENSSL ocsp -index index.txt -CA inter.crt -rsigner respondedor.crt -rkey respondedor.key -reqin "req-$c.der" \
      -ndays 3650 -respout "ocsp-$c.der" 2>/dev/null
  done
  # Assinada pela própria AC, sem respondedor delegado.
  $OPENSSL ocsp -index index.txt -CA inter.crt -rsigner inter.crt -rkey inter.key -reqin req-bom.der -ndays 3650 -respout ocsp-bom-ac.der 2>/dev/null
  # Assinada por quem não pode: a folha "bom", que não tem o OCSPSigning.
  $OPENSSL ocsp -index index.txt -CA inter.crt -rsigner bom.crt -rkey bom.key -reqin req-revogado.der -ndays 3650 -respout ocsp-intruso.der 2>/dev/null
  # index.txt fica: os testes respondem OCSP com ele pelo próprio OpenSSL (com o nonce do pedido).
  rm -rf emitidos serial* crlnumber* req-*.der index.txt.old index.txt.attr.old
)
rm -f leaf.csr ecpf.csr ca.srl
echo "fixtures em $OUT: $(ls *.pfx | wc -l | tr -d ' ') arquivos .pfx"
