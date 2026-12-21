import { Dumbbell, Home, Laptop, type LucideIcon, Shirt, ShoppingBasket, Sparkles } from "lucide-react";

const LOOKS: Record<string, { icon: LucideIcon; tint: string }> = {
  Fashion: { icon: Shirt, tint: "from-rose-100 to-orange-100 text-rose-500" },
  Electronics: { icon: Laptop, tint: "from-sky-100 to-indigo-100 text-indigo-500" },
  Home: { icon: Home, tint: "from-amber-100 to-lime-100 text-amber-600" },
  Beauty: { icon: Sparkles, tint: "from-fuchsia-100 to-pink-100 text-fuchsia-500" },
  Groceries: { icon: ShoppingBasket, tint: "from-emerald-100 to-teal-100 text-emerald-600" },
  Sports: { icon: Dumbbell, tint: "from-cyan-100 to-blue-100 text-cyan-600" },
};

/** The seller's photo, or a tinted placeholder for its category. */
export function ProductImage({
  title,
  category,
  imageUrl,
  className = "",
}: {
  title: string;
  category: string;
  imageUrl: string | null;
  className?: string;
}) {
  if (imageUrl) {
    // Sellers paste images from any https host, so the plain element is used.
    return <img src={imageUrl} alt={title} className={`object-cover ${className}`} loading="lazy" referrerPolicy="no-referrer" />;
  }
  const look = LOOKS[category] ?? LOOKS.Home;
  const Icon = look.icon;
  return (
    <div className={`flex items-center justify-center bg-gradient-to-br ${look.tint} ${className}`} role="img" aria-label={title}>
      <Icon className="h-1/3 w-1/3" aria-hidden />
    </div>
  );
}
