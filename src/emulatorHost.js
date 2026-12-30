// Dove stanno gli emulatori, visto dalla pagina aperta. Sullo stesso computer
// l'indirizzo locale; da un telefono (http://192.168.1.20:5373, l'ambiente di
// prova: docs/ambiente-di-prova.md) il computer da cui arriva la pagina, perché
// «localhost» lì sarebbe il telefono. Puro; si usa solo con USE_EMULATOR.
const THIS_COMPUTER = /^(localhost|.+\.localhost|127(\.\d+){3}|\[?::1\]?)$/;

export function emulatorHost(pageHost, local) {
  return !pageHost || THIS_COMPUTER.test(pageHost) ? local : pageHost;
}
