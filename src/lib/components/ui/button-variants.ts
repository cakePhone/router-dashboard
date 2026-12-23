import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'ghost' | 'soft' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const variants: Record<ButtonVariant, string> = {
	primary: 'bg-fg text-black hover:bg-white/90',
	ghost: 'bg-transparent text-fg hover:border-border hover:bg-white/6',
	soft: 'border-border bg-white/6 text-fg hover:bg-white/10',
	danger: 'border-danger/35 bg-danger/15 text-danger hover:bg-danger/20',
};

const sizes: Record<ButtonSize, string> = {
	sm: 'h-[34px] rounded-[0.65rem] px-2.5 text-[0.82rem] max-sm:h-[38px]',
	md: '',
	lg: 'h-[46px] px-5 text-[0.95rem]',
	icon: 'w-10 px-0',
};

export function buttonVariants(
	variant: ButtonVariant = 'ghost',
	size: ButtonSize = 'md',
	className = '',
): string {
	return cn(
		'inline-flex h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md max-sm:h-[40px] border border-transparent px-3.5 font-mono text-xs uppercase tracking-[0.04em] transition duration-150 hover:-translate-y-px active:translate-y-0 disabled:pointer-events-none disabled:opacity-55 aria-busy:pointer-events-none aria-busy:opacity-55 [&_svg]:size-4',
		variants[variant],
		sizes[size],
		className,
	);
}
