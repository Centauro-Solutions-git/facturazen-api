ANTES DE COMENZAR, lee íntegramente `AGENTS.md` y cumple todas sus instrucciones.

Actúa como Principal Software Architect y Senior Backend Developer.

Estamos cerrando QA-API-01 en la rama actual de integridad tributaria.

Realiza únicamente dos verificaciones finales:

1. Confirmar la precedencia de errores cuando una línea contiene simultáneamente regalía/bonificación, IVA cobrado en fábrica 01 y exoneración. Verificar el identificador de ambigüedad que realmente se devuelve y comprobar que las pruebas reflejan el comportamiento esperado. No modificar la precedencia sin justificación.

2. Confirmar el contrato HTTP real cuando NormativeGuard lanza AMB-08. Verificar el status, el código público del error y ambiguityId. Contrastar con docs/contratos/http-api.md y corregir únicamente las inconsistencias documentales o de pruebas comprobadas.

Además, comprobar que las pruebas individuales de regalías, bonificaciones, IVA cobrado en fábrica y exoneraciones válidas siguen presentes.

Ejecutar las validaciones completas si se modifica cualquier archivo.

No cambiar de rama, no modificar fórmulas, no hacer commits, merges ni push.

Entregar una respuesta breve con el resultado de ambas verificaciones y una recomendación final de integración.