# Builds one of the Java services: docker build --build-arg SERVICE=payment-api .
FROM eclipse-temurin:25-jdk-noble AS build
WORKDIR /build
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY payment-events/pom.xml payment-events/
COPY payment-api/pom.xml payment-api/
COPY decision-service/pom.xml decision-service/
# A build without code downloads the packages. Docker reuses this layer until a pom.xml changes.
RUN ./mvnw -B -q package -DskipTests -Dspring-boot.repackage.skip
COPY payment-events/src payment-events/src
COPY payment-api/src/main payment-api/src/main
COPY decision-service/src/main decision-service/src/main
RUN ./mvnw -B -q package -DskipTests

FROM eclipse-temurin:25-jre-noble
ARG SERVICE
RUN useradd --system --no-create-home app
USER app
COPY --from=build /build/${SERVICE}/target/${SERVICE}-app.jar /app.jar
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app.jar"]
