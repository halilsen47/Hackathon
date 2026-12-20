import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../../components/Layout";

/** Giriş ve kayıt sayfalarının ortak çerçevesi. */
export function AuthShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50 to-stone-50">
      <div className={`mx-auto px-4 py-10 ${wide ? "max-w-3xl" : "max-w-md"}`}>
        <div className="mb-8 flex flex-col items-center text-center">
          <Link to="/" aria-label="Tanıtım sayfasına dön"><Logo /></Link>
          <p className="mt-3 max-w-sm text-sm text-stone-500">
            Öğrencileri gönüllü eğitmenler, mentorlar ve bağışçılarla buluşturan platform.
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
