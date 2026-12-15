-- Dados iniciais da viagem

insert into public.vg_pessoas (nome, casal, ordem) values
  ('Roberto', 'Roberto e Marcia', 1),
  ('Marcia', 'Roberto e Marcia', 2),
  ('João', 'João e Isadora', 3),
  ('Isadora', 'João e Isadora', 4),
  ('Fernando', 'Fernando e Alana', 5),
  ('Alana', 'Fernando e Alana', 6),
  ('Rodrigo', 'Rodrigo e Bruna', 7),
  ('Bruna', 'Rodrigo e Bruna', 8);

-- Café, almoço, lanche e jantar de 28/12 a 03/01 (apaguem as que não usarem)
insert into public.vg_refeicoes (data, tipo, ordem)
select d::date, t.tipo, t.ordem
from generate_series('2026-12-28'::date, '2027-01-03'::date, interval '1 day') as d
cross join (values ('cafe', 1), ('almoco', 2), ('lanche', 3), ('jantar', 4)) as t(tipo, ordem);

-- Ceia de Réveillon
insert into public.vg_refeicoes (data, tipo, ordem) values ('2026-12-31', 'ceia', 5);

insert into public.vg_casa (titulo, texto, ordem) values
  ('Casa Krueger', '5 suítes. A casa comporta até 14 pessoas (incluindo crianças).', 1),
  ('Conforto', 'Ar-condicionado quente e frio. Aquecimento a gás. Wi-Fi.', 2),
  ('Cozinha e churrasco', '2 churrasqueiras. Fogão a lenha. 2 fogões a gás. Forno elétrico. Micro-ondas. Cozinha bem equipada, com bastante louça, air fryer, sanduicheira, liquidificador, mixer e cafeteira. 2 geladeiras. Cervejeira.', 3),
  ('Lazer', '4 caiaques. 1 prancha de stand up. Coletes salva-vidas. Deck flutuante. Pedalinho.', 4),
  ('Links', 'Airbnb: https://www.airbnb.com.br/rooms/857236384739113940
Mapa: https://maps.app.goo.gl/JUZFGZ6KPcE1S2iV9
Instagram: https://www.instagram.com/casakrueger.riobonito/', 5),
  ('Anotações', 'Senha do Wi-Fi, horário de check-in e check-out, regras da casa: escrevam aqui quando souberem.', 6);
