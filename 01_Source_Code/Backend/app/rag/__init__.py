"""RAG embedding, precedent ingestion, and vector retrieval modules."""

from app.rag.embeddings import (
    EMBEDDING_DIMENSIONS,
    EMBEDDING_MODEL,
    EmbeddingError,
    GeminiEmbeddingService,
)
from app.rag.ingestion import (
    APPROVED_DATA_ORIGINS,
    GRIEVANCE_HISTORY_COLLECTION,
    PRECEDENT_VECTORS_COLLECTION,
    PrecedentIngestionReport,
    PrecedentVectorIngestionService,
    is_eligible_precedent_record,
    sanitize_complaint_text,
)
from app.rag.retriever import (
    VECTOR_SEARCH_INDEX_NAME,
    MongoPrecedentRetriever,
    PrecedentRetrievalError,
    sanitize_returned_resolution_text,
)

__all__ = [
    "APPROVED_DATA_ORIGINS",
    "EMBEDDING_DIMENSIONS",
    "EMBEDDING_MODEL",
    "EmbeddingError",
    "GRIEVANCE_HISTORY_COLLECTION",
    "GeminiEmbeddingService",
    "MongoPrecedentRetriever",
    "PRECEDENT_VECTORS_COLLECTION",
    "PrecedentIngestionReport",
    "PrecedentRetrievalError",
    "PrecedentVectorIngestionService",
    "VECTOR_SEARCH_INDEX_NAME",
    "is_eligible_precedent_record",
    "sanitize_complaint_text",
    "sanitize_returned_resolution_text",
]
