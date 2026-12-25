import { Link } from "react-router-dom";
import { useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Focus,
  Images,
  MoveRight,
  RotateCcw,
  ScanFace,
  Search,
} from "lucide-react";
import { EuakiMark } from "@/themes/brand-marks";
import "./landing.css";

const photos = [
  { file: "festival", alt: "Participante sorrindo em um festival ao pôr do sol", x: 53, y: 44, width: 28 },
  { file: "corrida", alt: "Corredores à beira-mar", x: 49, y: 18, width: 23 },
  { file: "pista", alt: "Amigas na pista de dança", x: 51, y: 51, width: 36 },
];

const steps = [
  {
    icon: Search,
    title: "Encontre seu evento",
    text: "Abra a Euaki e procure a festa, o show ou a corrida de que você participou. Toque no evento para abrir o álbum.",
  },
  {
    icon: ScanFace,
    title: "Tire uma selfie",
    text: "Autorize a busca por reconhecimento facial e tire uma selfie ou escolha uma foto do seu rosto na galeria.",
  },
  {
    icon: Images,
    title: "Veja suas fotos",
    text: "Em segundos, a Euaki reúne as fotos em que você aparece. Escolha as favoritas e baixe direto no celular.",
  },
];

const email = "contact@euaki.app";
const message =
  "Oi, Euaki! Quero uma proposta para o meu evento.\n\nTipo de evento: \nData: \nPúblico estimado: \n";
const mailto = `mailto:${email}?subject=${encodeURIComponent("Proposta para meu evento")}&body=${encodeURIComponent(message)}`;

function Brand() {
  return (
    <a className="org-brand" href="/">
      <EuakiMark size={38} />
      Euaki
    </a>
  );
}

function Aperture() {
  const blade =
    "M447 145 C363 48 193 58 116 147 C32 247 93 370 256 370 C355 370 405 256 339 180 C457 236 421 412 256 412 C105 412 2 309 47 181 C111 -8 355 -11 447 145Z";

  return (
    <svg className="org-aperture" viewBox="0 0 512 512" fill="#25211f" aria-hidden>
      <circle className="org-iris" cx="256" cy="256" r="114" fill="none" stroke="#25211f" />
      <path d={blade} />
      <path d={blade} transform="rotate(180 256 256)" />
      <circle className="org-spark" cx="301" cy="211" r="24" fill="#ff4d1c" />
    </svg>
  );
}

function PhotoStack() {
  const [take, setTake] = useState(0);
  const [current, setCurrent] = useState(0);
  const move = (delta: number) => setCurrent((current + delta + photos.length) % photos.length);
  return (
    <div className="org-gallery" role="group" aria-label="Exemplos de fotos de eventos">
      <div className="org-stack" key={take}>
        <Aperture />
        {photos.map(({ file, alt, x, y, width }, index) => {
          const position = (index - current + photos.length) % photos.length;
          return (
            <div key={file} className={`org-print print-${position}`} aria-hidden={position !== 0}>
              <img src={`/${file}.webp`} alt={alt} />
              {position === 0 && (
                <svg
                  className="org-focus"
                  style={{ left: x + "%", top: y + "%", width: width + "%" }}
                  viewBox="0 0 100 100"
                  aria-hidden
                >
                  <path
                    d="M2 24V9Q2 2 9 2H24 M76 2H91Q98 2 98 9V24 M98 76V91Q98 98 91 98H76 M24 98H9Q2 98 2 91V76"
                    fill="none"
                    stroke="white"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>
          );
        })}
        {current === 0 && (
          <div className="org-match">
            <img src="/selfie.webp" alt="Selfie da participante" />
            <span>
              <Check size={18} strokeWidth={3.5} />
            </span>
          </div>
        )}
      </div>
      <div className="org-controls">
        <button aria-label="Foto anterior" onClick={() => move(-1)}>
          <ArrowLeft size={19} />
        </button>
        <span aria-live="polite" aria-atomic="true">
          0{current + 1} <span>/ 03</span>
          <span className="sr-only">{photos[current].alt}</span>
        </span>
        <button aria-label="Próxima foto" onClick={() => move(1)}>
          <ArrowRight size={19} />
        </button>
        <button
          className="org-replay"
          aria-label="Repetir animação"
          title="Repetir animação"
          onClick={() => setTake((value) => value + 1)}
        >
          <RotateCcw size={18} />
        </button>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="org">
      <title>Euaki | Encontre suas fotos com uma selfie</title>
      <header className="org-wrap">
        <Brand />
        <nav>
          <a href="#como-funciona">Como funciona</a>
          <a href="#recursos">Para organizadores</a>
        </nav>
        <Link to="/app" className="org-button">
          Buscar minhas fotos <ArrowUpRight size={18} />
        </Link>
      </header>
      <main>
        <section className="org-wrap org-hero">
          <div>
            <h1>
              Se encontre
              <br />
              no meio da
              <br />
              <em>
                multidão.
                <svg viewBox="0 0 56 60" aria-hidden>
                  <path
                    d="M6 30L14 5M20 39L46 18M27 53L51 51"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                </svg>
              </em>
            </h1>
            <p>
              Foi à festa, ao show ou à corrida? Tire uma selfie e encontre suas fotos sem precisar olhar o
              álbum inteiro.
            </p>
            <div className="org-actions">
              <Link className="org-button" to="/app">
                Buscar minhas fotos <Search size={19} />
              </Link>
              <a href="#como-funciona">
                Como funciona <ArrowDown size={17} />
              </a>
            </div>
          </div>
          <PhotoStack />
        </section>
        <div className="org-proof">
          <div className="org-wrap">
            <div aria-hidden="true">
              <img src="/selfie.webp" alt="" />
              <MoveRight color="#ff4d1c" size={38} />
              <img src="/festival.webp" alt="" />
              <img src="/festa.webp" alt="" />
            </div>
            <strong>
              Uma selfie. <em>Olha Euaki!</em>
            </strong>
          </div>
        </div>
        <section id="como-funciona" className="org-wrap org-section">
          <h2>
            Milhares de fotos.
            <br />
            As suas em <em>segundos.</em>
          </h2>
          <ol>
            {steps.map(({ icon: Icon, title, text }, i) => (
              <li key={title}>
                <div>
                  <Icon size={32} />0{i + 1}
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section id="recursos" className="org-wrap org-section">
          <div className="org-example">
            <img src="/festa.webp" alt="Amigos em uma festa universitária" />
            <div>
              <EuakiMark size={30} /> Festa do curso{" "}
              <span>
                Buscar com selfie <Focus size={18} />
              </span>
            </div>
          </div>
          <div>
            <div className="org-label">Para organizadores</div>
            <h2>
              O pós-evento
              <br />
              também é <em>seu.</em>
            </h2>
            <h3>Sua marca acompanha as fotos</h3>
            <p>
              Personalize a página com seu logo, suas cores e seu Instagram. Quem voltar para buscar fotos de
              outro evento encontra os álbuns no mesmo lugar.
            </p>
            <h3>Menos pedidos no direct</h3>
            <p>
              O participante pode usar até três selfies de ângulos diferentes para encontrar mais fotos e
              baixar as favoritas pelo celular.
            </p>
          </div>
        </section>
        <section id="contato">
          <div className="org-label">Preços e contato</div>
          <h2>
            Qual é o seu
            <br />
            próximo <em>evento?</em>
          </h2>
          <p>
            Conta pra gente o que você está preparando e quantas pessoas espera receber. A gente monta uma
            proposta pro seu evento.
          </p>
          <a className="org-button" href={mailto}>
            Pedir uma proposta <ArrowUpRight size={20} />
          </a>
          <a href={mailto}>{email}</a>
        </section>
      </main>
      <footer className="org-wrap">
        <Brand />
        <Link to="/app">
          Buscar minhas fotos <ArrowUpRight size={18} />
        </Link>
      </footer>
    </div>
  );
}
