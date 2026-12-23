-- Nicknames do Free Fire podem ter letras estilizadas, símbolos, emojis e espaços invisíveis.
-- Passa a aceitar qualquer carácter Unicode visível ou invisível (só não aceita caracteres de controlo), 1 a 30 caracteres.
alter table public.profiles drop constraint nickname_format;
alter table public.profiles add constraint nickname_format
  check (char_length(nickname) between 1 and 30 and nickname !~ '[[:cntrl:]]');
