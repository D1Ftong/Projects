/** Письма с OTP часто фильтруются в «Спам» — предупреждаем до и после отправки. */
export function EmailCodeSpamNotice({ className = '' }: { className?: string }) {
  return (
    <p
      className={`auth-spam-notice${className ? ` ${className}` : ''}`}
      role="note"
    >
      Письма с кодом иногда попадают в «Спам» или «Нежелательная почта». Если во входящих
      ничего нет — проверьте эти папки; при необходимости отметьте письмо как «Не спам».
    </p>
  );
}
