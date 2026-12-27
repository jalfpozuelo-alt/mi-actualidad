# Filtro geográfico de noticias

El recolector conserva la procedencia del medio (`countryCode`) y aplica una
regla adicional al titular traducido:

- se conservan las noticias que no identifican explícitamente otro país;
- se conservan siempre las noticias que mencionan España;
- se descartan los titulares que identifican expresamente un país distinto del
  país de la fuente.

La regla permite que una fuente de Estados Unidos publique su agenda nacional,
que una fuente brasileña publique noticias de Brasil y que cualquier fuente
extranjera conserve una noticia relevante sobre España. Los titulares locales
que no nombran país ni ciudad no se eliminan por inferencia: el filtro solo
descarta conflictos geográficos explícitos.
