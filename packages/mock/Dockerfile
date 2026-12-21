# Simulador da SEFIN Nacional e do ADN (nfse-lite). Sem dependências: só o Node.
#   docker build -t nfse-lite-mock packages/mock
#   docker run --rm -p 127.0.0.1:8443:8443 nfse-lite-mock   # só na sua máquina
#   curl -sk https://localhost:8443/__mock/ca > nfse-lite-mock-ca.pem   # a CA a confiar
# O certificado vale para localhost e 127.0.0.1; outro nome: acrescente --nome <host>.
FROM node:24-alpine
WORKDIR /mock
COPY src ./src
USER node
EXPOSE 8443
ENTRYPOINT ["node", "src/cli.ts", "--host", "0.0.0.0", "--porta", "8443", "--ca", "/tmp/nfse-lite-mock-ca.pem"]
